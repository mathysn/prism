import "./styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { followSystemTheme } from "./theme";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element in index.html");
}

followSystemTheme();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
