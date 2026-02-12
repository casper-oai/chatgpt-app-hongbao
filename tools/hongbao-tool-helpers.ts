import type { ToolHandlerContext, ToolResponse } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";

type ToolPayload = Record<string, unknown>;

export function successResponse(message: string, payload: ToolPayload): ToolResponse {
  return {
    content: [{ type: "text", text: message }],
    structuredContent: {
      ok: true,
      ...payload,
    },
  };
}

export function errorResponse(
  context: ToolHandlerContext,
  message: string,
  fallbackMessage: string,
): ToolResponse {
  return {
    content: [{ type: "text", text: fallbackMessage }],
    structuredContent: {
      ok: false,
      error: message,
      state: hongbaoStore.getAppState(context.sessionUserId),
    },
  };
}
