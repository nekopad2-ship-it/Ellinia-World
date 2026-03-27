import { useEffect, useMemo, useState } from "react";
import type { RecipeTemplate } from "./api";

type InventoryRow = {
  itemTemplateId: string;
  quantity: number;
  template?: {
    id: string;
    name: string;
    itemType: "weapon" | "armor" | "consumable" | "material" | "quest";
  };
};

type CraftingModalProps = {
  open: boolean;
  onClose: () => void;
  recipes: RecipeTemplate[];
  inventoryRows: InventoryRow[];
  playerClass: string;
  onCraft: (recipeId: string, recipeName: string) => void;
  controlsDisabled: boolean;
  isTurnProcessing: boolean;
};

function deriveOutputType(
  recipe: RecipeTemplate,
  itemTypeById: Map<string, string>
): "weapon" | "armor" | "consumable" {
  const mappedType = itemTypeById.get(recipe.outputItemTemplateId);
  if (mappedType === "weapon" || mappedType === "armor" || mappedType === "consumable") {
    return mappedType;
  }
  if (recipe.outputItemTemplateId.includes("armor")) return "armor";
  if (
    recipe.outputItemTemplateId.includes("potion") ||
    recipe.outputItemTemplateId.includes("antidote")
  ) {
    return "consumable";
  }
  return "weapon";
}

export function CraftingModal({
  open,
  onClose,
  recipes,
  inventoryRows,
  playerClass,
  onCraft,
  controlsDisabled,
  isTurnProcessing
}: CraftingModalProps) {
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const itemNameById = new Map<string, string>();
  const itemTypeById = new Map<string, string>();
  const inventoryQtyById = new Map<string, number>();
  for (const row of inventoryRows) {
    itemNameById.set(row.itemTemplateId, row.template?.name ?? row.itemTemplateId);
    if (row.template?.itemType) {
      itemTypeById.set(row.itemTemplateId, row.template.itemType);
    }
    inventoryQtyById.set(
      row.itemTemplateId,
      (inventoryQtyById.get(row.itemTemplateId) ?? 0) + row.quantity
    );
  }

  const stationLabel = playerClass === "blacksmith" ? "Forge" : "Alchemy Table";
  const recipeListLabel = playerClass === "blacksmith" ? "WEAPON RECIPES" : "ALCHEMY RECIPES";

  const filteredRecipes = useMemo(
    () =>
      recipes.filter((recipe) =>
        recipe.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ),
    [recipes, searchQuery]
  );

  useEffect(() => {
    if (!open) return;
    if (filteredRecipes.length === 0) {
      setSelectedRecipeId(null);
      return;
    }
    const hasSelected = filteredRecipes.some((recipe) => recipe.id === selectedRecipeId);
    if (!hasSelected) {
      setSelectedRecipeId(filteredRecipes[0]!.id);
    }
  }, [open, filteredRecipes, selectedRecipeId]);

  const selectedRecipe =
    filteredRecipes.find((recipe) => recipe.id === selectedRecipeId) ?? null;

  function canCraft(recipe: RecipeTemplate) {
    return recipe.ingredientsJson.every(
      (ingredient) => (inventoryQtyById.get(ingredient.itemTemplateId) ?? 0) >= ingredient.quantity
    );
  }

  function missingCount(recipe: RecipeTemplate) {
    return recipe.ingredientsJson.filter(
      (ingredient) => (inventoryQtyById.get(ingredient.itemTemplateId) ?? 0) < ingredient.quantity
    ).length;
  }

  if (!open) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/70 supports-[backdrop-filter:blur(0px)]:bg-black/55 supports-[backdrop-filter:blur(0px)]:backdrop-blur-[2px]"
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center px-6 pb-24 pt-8">
        <div
          className="w-full max-w-[900px] rounded-[28px] border border-[#5A4A2A] bg-[#11141B] p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]"
          style={{ minHeight: 480 }}
        >
          <div className="mb-4 flex items-start justify-between border-b border-[#2A3140] pb-4">
            <div>
              <p className="ell-kicker">{stationLabel.toUpperCase()}</p>
              <h2 className="ell-title text-xl">Crafting Station</h2>
            </div>
            <button type="button" onClick={onClose} className="ell-btn-secondary px-3 py-2">
              Close
            </button>
          </div>

          <div className="grid h-[calc(100%-88px)] min-h-[360px] grid-cols-[300px_1fr]">
            <section className="border-r border-[#2A3140] pr-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="ell-kicker">{recipeListLabel}</p>
                <input
                  placeholder="Search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  className="rounded border border-[#2A3140] bg-[#0B0D12] px-2 py-1 text-xs text-[#C8C0B2]"
                />
              </div>
              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                {filteredRecipes.map((recipe) => (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => setSelectedRecipeId(recipe.id)}
                    className={`w-full flex items-center gap-3 rounded-lg border p-3 text-left transition ${
                      selectedRecipe?.id === recipe.id
                        ? "border-[#5A4A2A] bg-[#1A1F28]"
                        : "border-[#2A3140] bg-[#141820] hover:border-[#5A4A2A]"
                    }`}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 8,
                        backgroundColor: "#0B0D12",
                        border: "1px solid #2A3140",
                        flexShrink: 0
                      }}
                    />
                    <div>
                      <p className="text-sm font-semibold text-[#F2EEE6]">{recipe.name}</p>
                      <p className={`text-xs ${canCraft(recipe) ? "text-green-400" : "text-rose-400"}`}>
                        {canCraft(recipe)
                          ? "Craftable"
                          : `Missing ${missingCount(recipe)} material${missingCount(recipe) > 1 ? "s" : ""}`}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="pl-4">
              {!selectedRecipe ? (
                <div className="flex h-full items-center justify-center">
                  <p className="italic text-[#8E877B]">Select a recipe to begin.</p>
                </div>
              ) : (
                <div>
                  <div className="mb-6 flex items-start gap-4">
                    <div
                      className="flex items-center justify-center rounded"
                      style={{
                        width: 64,
                        height: 64,
                        backgroundColor: "#0B0D12",
                        border: "1px solid #2A3140"
                      }}
                    >
                      <span className="text-xs text-[#8E877B]">Recipe art</span>
                    </div>
                    <div>
                      <p className="ell-title text-2xl text-[#E3C98B]">
                        {selectedRecipe.outputItemName ?? selectedRecipe.outputItemTemplateId}
                      </p>
                      <p className="mt-1 text-sm italic text-[#C8C0B2]">{selectedRecipe.description}</p>
                    </div>
                  </div>

                  <div className="mb-4 grid grid-cols-2 gap-4">
                    <div>
                      <p className="ell-kicker mb-3">REQUIRED MATERIALS</p>
                      {selectedRecipe.ingredientsJson.map((ingredient) => {
                        const playerQty = inventoryQtyById.get(ingredient.itemTemplateId) ?? 0;
                        const requiredQty = ingredient.quantity;
                        const ingredientName =
                          itemNameById.get(ingredient.itemTemplateId) ?? ingredient.itemTemplateId;
                        const ingredientType =
                          (itemTypeById.get(ingredient.itemTemplateId) ?? "material").toUpperCase();
                        const sufficient = playerQty >= requiredQty;
                        return (
                          <div
                            key={`${selectedRecipe.id}-${ingredient.itemTemplateId}`}
                            className="mb-2 flex items-center gap-3 rounded border border-[#2A3140] bg-[#141820] p-2"
                          >
                            <div
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 8,
                                backgroundColor: "#0B0D12",
                                border: "1px solid #2A3140"
                              }}
                            />
                            <div>
                              <p className="text-sm text-[#F2EEE6]">{ingredientName}</p>
                              <p className="text-xs uppercase text-[#8E877B]">{ingredientType}</p>
                            </div>
                            <p className={`ml-auto text-sm ${sufficient ? "text-green-400" : "text-rose-400"}`}>
                              {playerQty} / {requiredQty}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div>
                      <p className="ell-kicker mb-3">CREATES</p>
                      <div className="mb-2 flex items-center gap-3 rounded border border-[#2A3140] bg-[#141820] p-2">
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 8,
                            backgroundColor: "#0B0D12",
                            border: "1px solid #2A3140"
                          }}
                        />
                        <div>
                          <p className="text-sm font-semibold text-[#F2EEE6]">
                            {selectedRecipe.outputItemName ?? selectedRecipe.outputItemTemplateId}
                          </p>
                          <p className="text-xs text-[#8E877B]">
                            {deriveOutputType(selectedRecipe, itemTypeById).replace(/^./, (c) => c.toUpperCase())} · x
                            {selectedRecipe.outputQuantity}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {!canCraft(selectedRecipe) ? (
                    <div className="mb-3 rounded border border-rose-800/50 bg-rose-950/60 px-4 py-2 text-sm text-rose-300">
                      Missing {missingCount(selectedRecipe)} required material
                      {missingCount(selectedRecipe) > 1 ? "s." : "."}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={!canCraft(selectedRecipe) || controlsDisabled || isTurnProcessing}
                    onClick={() => {
                      onCraft(selectedRecipe.id, selectedRecipe.name);
                      onClose();
                    }}
                    className="ell-btn-primary w-full py-3 text-sm font-semibold disabled:opacity-60"
                  >
                    Craft
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
