import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const openHongbaoInput = z.object({
  hongbao_id: z.string().uuid().optional().describe("Hongbao id to open. Defaults to latest openable."),
});

export default defineTool({
  name: "open_hongbao",
  title: "Open Hongbao",
  description: "Open a Hongbao and claim your amount. For winner-takes-all, only one user succeeds.",
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: openHongbaoInput,
  ui: "hongbao",
  invoking: "Opening Hongbao",
  invoked: "Hongbao opened",
  handler(input, context) {
    try {
      const result = hongbaoStore.openHongbao({
        sessionUserId: context.sessionUserId,
        hongbaoId: input.hongbao_id,
      });

      return successResponse("Hongbao opened.", {
        amount_received: result.amount_received,
        hongbao_status: result.hongbao_status,
        state: result.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to receive Hongbao.";
      if (message === "Already claimed") {
        return errorResponse(context, message, "Already claimed");
      }
      return errorResponse(context, message, "Failed to receive Hongbao.");
    }
  },
});
