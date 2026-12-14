import type { App } from "@modelcontextprotocol/ext-apps";

/**
 * Adapt the MCP Apps host API to Maestro's application-facing port.
 */
export class McpHostGateway {

  private readonly app: App;

  public constructor(app: App) {
    this.app = app;
  }

  public async callServerTool<T>(
    name: string,
    argumentsMap: Record<string, unknown>
  ): Promise<T> {

    const result = await this.app.callServerTool({
      name,
      arguments: argumentsMap
    });
    const texts = result.content
      .filter((item) => item.type === "text")
      .map((item) => ("text" in item ? item.text : ""))
      .filter((text) => text.trim().length > 0);

    if (result.isError) {
      throw new Error(texts.join("\n") || "Das Maestro-Backend hat einen Fehler gemeldet.");
    }

    // ChatGPT kann der Antwort eigene Textteile hinzufügen. Deshalb wird jeder Teil einzeln gelesen und der
    // erste verwendet, der gültiges JSON enthält, statt alle Teile zu einem Text zusammenzuhängen.
    for (const text of texts) {
      try {
        return JSON.parse(text) as T;
      } catch {
        // Kein JSON, nächsten Textteil versuchen.
      }
    }
    const structured = (result as { structuredContent?: unknown }).structuredContent;
    if (structured !== undefined && structured !== null) {
      return structured as T;
    }
    if (texts.length === 0) {
      throw new Error("Das Maestro-Backend hat keine Daten geliefert.");
    }
    throw new Error("Die Antwort des Maestro-Backends enthält kein lesbares JSON: "
      + texts.map((text) => text.slice(0, 120)).join(" | "));
  }

  public async updateModelContext(context: string): Promise<void> {
    await this.app.updateModelContext({
      content: [{ type: "text", text: context }]
    });
  }

  /**
   * Eine Nachricht mit Text und Audio an den Chat; liefert, ob ChatGPT sie angenommen hat. Ob ChatGPT Audio aus
   * einer App annimmt, ist nicht dokumentiert – deshalb wird das Ergebnis zurückgegeben statt geworfen.
   */
  public async sendAudioMessage(text: string, data: string, mimeType: string): Promise<{ accepted: boolean; detail: string }> {
    try {
      const result = await this.app.sendMessage({
        role: "user",
        content: [{ type: "text", text }, { type: "audio", data, mimeType }]
      });
      return { accepted: !result.isError, detail: result.isError ? "ChatGPT hat die Nachricht abgelehnt" : "angenommen" };
    } catch (error: unknown) {
      return { accepted: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  public async sendMessage(message: string): Promise<void> {
    const result = await this.app.sendMessage({
      role: "user",
      content: [{ type: "text", text: message }]
    });

    if (result.isError) {
      throw new Error("ChatGPT did not accept the Maestro message.");
    }
  }
}
