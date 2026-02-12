import path from "node:path";
import { HongbaoStore } from "./hongbao-store";

const dbPath = path.resolve(process.cwd(), "data", "hongbao.sqlite");

export const hongbaoStore = new HongbaoStore(dbPath);
