import { z } from "zod/v3";
import { defineTool } from "../utils/define-tool";
import { hongbaoStore } from "../utils/hongbao-runtime";
import { errorResponse, successResponse } from "./hongbao-tool-helpers";

const createGroupInput = z.object({
  group_name: z.string().min(1).describe("Group name to create."),
  display_name: z.string().min(1).describe("Display name for this ChatGPT thread."),
});

export default defineTool({
  name: "create_group",
  title: "Create Group",
  description: "Create a new Hongbao group and set it as your active group.",
  annotations: {
    readOnlyHint: false,
    openWorldHint: false,
    destructiveHint: false,
  },
  input: createGroupInput,
  ui: "hongbao",
  invoking: "Creating group",
  invoked: "Group created",
  handler(input, context) {
    try {
      const result = hongbaoStore.createGroup({
        sessionUserId: context.sessionUserId,
        displayName: input.display_name,
        groupName: input.group_name,
      });

      return successResponse("Group created.", {
        group_id: result.group_id,
        group_code: result.group_code,
        state: result.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to create group.";
      return errorResponse(context, message, "Failed to create group.");
    }
  },
});
