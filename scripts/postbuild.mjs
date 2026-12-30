import { copyFile } from "node:fs/promises";

await copyFile("dist/vyrelm/404/index.html", "dist/vyrelm/404.html");
