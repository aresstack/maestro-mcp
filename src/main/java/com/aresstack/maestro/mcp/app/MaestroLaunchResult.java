package com.aresstack.maestro.mcp.app;

/**
 * Describe the result of opening the Maestro learning workspace.
 */
public final class MaestroLaunchResult {

    private final String app;
    private final String status;
    private final String message;

    public MaestroLaunchResult(String app, String status, String message) {
        this.app = app;
        this.status = status;
        this.message = message;
    }

    public String getApp() {
        return app;
    }

    public String getStatus() {
        return status;
    }

    public String getMessage() {
        return message;
    }
}
