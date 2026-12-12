import type { App } from "@modelcontextprotocol/ext-apps";

/**
 * Adapt the MCP Apps host API to Maestro's application-facing port.
 */
export class McpHostGateway {

  private readonly app: App;

  public constructor(app: App) {
    this.app = app;
  }

  public async updateModelContext(context: string): Promise<void> {
    await this.app.updateModelContext({
      content: [{ type: "text", text: context }]
    });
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
