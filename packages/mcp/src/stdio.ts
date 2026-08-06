import { serveStdio } from "@modelcontextprotocol/server/stdio";

import { createBscsMcpServerFactory, type CreateBscsMcpServerOptions } from "./server.js";
import { loadBscsSdkClient, type BscsSdkClient } from "./sdk-client.js";

export type ServeBscsStdioOptions = Omit<CreateBscsMcpServerOptions, "sdk"> & {
  sdk?: BscsSdkClient;
};

/**
 * Local MCP entry: modern protocol only.
 */
export function serveBscsStdio(
  options: ServeBscsStdioOptions = {},
): ReturnType<typeof serveStdio> {
  const sdk = options.sdk ?? loadBscsSdkClient();
  const factory = createBscsMcpServerFactory({
    sdk,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.version !== undefined ? { version: options.version } : {}),
    ...(options.logger !== undefined ? { logger: options.logger } : {}),
  });
  return serveStdio(factory, { legacy: "reject" });
}
