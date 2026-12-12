import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import MaestroApp from "./MaestroApp";
import "./maestro.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MaestroApp />
  </StrictMode>
);
