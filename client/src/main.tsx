import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CampaignSelectScreen } from "./components/CampaignSelectScreen";
import { GameScreen } from "./components/GameScreen";
import { useGameStore } from "./components/gameStore";
import "./index.css";

const queryClient = new QueryClient();

function App() {
  const currentScreen = useGameStore((state) => state.currentScreen);

  if (currentScreen === "campaign-select") {
    return <CampaignSelectScreen />;
  }

  return <GameScreen />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
);
