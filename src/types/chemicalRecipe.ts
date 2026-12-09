export interface ChemicalRecipeIngredient {
  lineId: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  companyName?: string;
  baseUnit: string;
  requiredQty: number;
  unit: string;
  qtyInBaseUnit: number;
  perOneQty: number;
  perOneBaseQty: number;
  rate?: number;
  perOneCost?: number;
}

export interface ChemicalRecipeWaterEntry {
  lineId: string;
  stage?: string;
  requiredQty: number;
  unit: string;
  qtyInLitres: number;
  perOneQty: number;
  perOneLitres: number;
}

export interface ChemicalRecipe {
  id: string;
  recipeNumber: string;
  companyId: string;
  companyName: string;
  poId: string;
  poNumber: string;
  customerPoNumber?: string | null;
  styleNo: string;
  itemName: string;
  poLineId: string;
  colourName: string;
  colourCode?: string | null;
  processType: string;
  poUnit: string;
  orderedQty: number;
  inwardQty: number;
  outwardQty: number;
  knownQuantity: number;
  waterEntries?: ChemicalRecipeWaterEntry[];
  totalWaterLitres?: number;
  perOneWaterLitres?: number;
  chemicals: ChemicalRecipeIngredient[];
  notes?: string;
  docType?: 'chemical_recipe';
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveChemicalRecipePayload {
  id?: string;
  companyId: string;
  companyName: string;
  poId: string;
  poNumber: string;
  customerPoNumber?: string | null;
  styleNo: string;
  itemName: string;
  poLineId: string;
  colourName: string;
  colourCode?: string | null;
  processType: string;
  poUnit: string;
  orderedQty: number;
  inwardQty: number;
  outwardQty: number;
  knownQuantity: number;
  waterEntries?: ChemicalRecipeWaterEntry[];
  chemicals: ChemicalRecipeIngredient[];
  notes?: string;
}
