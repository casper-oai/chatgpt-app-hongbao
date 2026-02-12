import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const getGroupHistoryInput = z.object({
  group_id: z.string().uuid().optional().describe("Group id to inspect. Defaults to active group."),
});

export default defineTool({
  name: "get_group_history",
  title: "Get Group History",
  description: "Return full Hongbao history and active board state for the selected group.",
  annotations: {
    readOnlyHint: true,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: getGroupHistoryInput,
  ui: "hongbao",
  invoking: "Loading history",
  invoked: "History ready",
  handler(input, context) {
    try {
      const result = hongbaoStore.getGroupHistory({
        sessionUserId: context.sessionUserId,
        groupId: input.group_id,
      });

      return successResponse("History loaded.", {
        group_id: result.group_id,
        group_name: result.group_name,
        members: result.members,
        active_hongbaos: result.active_hongbaos,
        history: result.history,
        state: result.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to load history.";
      return errorResponse(context, message, "Failed to load history.");
    }
  },
});
