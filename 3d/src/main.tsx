import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ShanshuiGame } from "./shanshui/ShanshuiGame";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShanshuiGame />
  </StrictMode>,
);
