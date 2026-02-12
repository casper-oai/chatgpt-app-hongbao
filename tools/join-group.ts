import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const joinGroupInput = z.object({
  group_code: z.string().length(6).describe("6-character group code."),
  display_name: z.string().min(1).describe("Display name for this ChatGPT thread."),
});

export default defineTool({
  name: "join_group",
  title: "Join Group",
  description: "Join an existing Hongbao group by code and make it active.",
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: joinGroupInput,
  ui: "hongbao",
  invoking: "Joining group",
  invoked: "Group joined",
  handler(input, context) {
    try {
      const result = hongbaoStore.joinGroup({
        sessionUserId: context.sessionUserId,
        displayName: input.display_name,
        groupCode: input.group_code,
      });

      return successResponse("Joined group.", {
        group_id: result.group_id,
        group_name: result.group_name,
        state: result.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to join group.";
      return errorResponse(context, message, "Failed to join group.");
    }
  },
});
