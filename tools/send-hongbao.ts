import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const sendHongbaoInput = z.object({
  group_id: z.string().uuid().optional().describe("Target group id. Defaults to active group."),
  total_amount: z.number().positive().describe("Total amount for this Hongbao."),
  distribution_type: z.enum(["random", "equal", "first_click"]),
});

export default defineTool({
  name: "send_hongbao",
  title: "Send Hongbao",
  description:
    "Send a Hongbao to your active group. Supports random, equal, and winner-takes-all (first_click).",
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: sendHongbaoInput,
  ui: "hongbao",
  invoking: "Sending Hongbao",
  invoked: "Hongbao sent",
  handler(input, context) {
    try {
      const result = hongbaoStore.sendHongbao({
        sessionUserId: context.sessionUserId,
        groupId: input.group_id,
        totalAmount: input.total_amount,
        distributionType: input.distribution_type,
      });

      return successResponse("Hongbao sent.", {
        hongbao_id: result.hongbao_id,
        status: result.status,
        state: result.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to send Hongbao.";
      return errorResponse(context, message, "Failed to send Hongbao.");
    }
  },
});
