import { createRoot } from "react-dom/client";
import "../app/globals.css";
import "../app/analytics.css";
import "../app/identity.css";
import "../app/draft-stage.css";
import "../app/workspace.css";
import "../app/matches.css";
import Page from "../app/page";
createRoot(document.getElementById("root")!).render(<Page />);
