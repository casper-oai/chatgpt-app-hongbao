import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const getWalletSummaryInput = z.object({
  group_id: z.string().uuid().optional().describe("Group id to summarize. Defaults to active group."),
});

export default defineTool({
  name: "get_wallet_summary",
  title: "Get Wallet Summary",
  description: "Get your sent and received totals plus history for a specific group.",
  annotations: {
    readOnlyHint: true,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: getWalletSummaryInput,
  ui: "hongbao",
  invoking: "Loading wallet",
  invoked: "Wallet ready",
  handler(input, context) {
    try {
      const summary = hongbaoStore.getWalletSummary({
        sessionUserId: context.sessionUserId,
        groupId: input.group_id,
      });

      return successResponse("Wallet loaded.", {
        total_sent: summary.total_sent,
        total_received: summary.total_received,
        hongbao_history: summary.hongbao_history,
        state: hongbaoStore.getAppState(context.sessionUserId),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load wallet.";
      return errorResponse(context, message, "Failed to load wallet.");
    }
  },
});
