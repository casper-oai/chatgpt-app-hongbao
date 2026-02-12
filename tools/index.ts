import type { ToolDefinition } from "../utils/define-tool";
import createGroupTool from "./create-group";
import getGroupHistoryTool from "./get-group-history";
import getWalletSummaryTool from "./get-wallet-summary";
import joinGroupTool from "./join-group";
import openHongbaoTool from "./open-hongbao";
import sendHongbaoTool from "./send-hongbao";

export const toolDefinitions: ToolDefinition[] = [
  createGroupTool,
  joinGroupTool,
  sendHongbaoTool,
  openHongbaoTool,
  getWalletSummaryTool,
  getGroupHistoryTool,
];
