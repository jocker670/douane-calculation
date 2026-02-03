
export enum Incoterm {
  FOB = 'FOB',
  CIF = 'CIF',
  DAP = 'DAP',
  CFR = 'CFR',
  EXW = 'EXW'
}

export enum DumRegime {
  ONLY_023 = 'ONLY_023',
  BOTH_023_312 = 'BOTH_023_312'
}

export interface CalculationInputs {
  incoterm: Incoterm;
  regime: DumRegime;
  valeurMerchandiseTotalEur: string;
  tauxChange: string;
  transportTotalMad: string;
  transportTotalEur: string; 
  transportEur023: string; // Specific for DAP BOTH
  transportEur312: string; // Specific for DAP BOTH
  royaltiesTotalesMad: string;
  poidsBrutTotal: string;
  poidsNet023: string;
  poidsNet312: string;
  valeurEur023: string;
  valeurEur312: string;
  // CFR Specific 312 breakdown
  valeurEur312Caisses: string;
  poidsNet312Caisses: string;
  valeurEur312Palettes: string;
  poidsNet312Palettes: string;
}

export interface ResultDetails {
  label?: string;
  valeurEur: number;
  valeurMad: number;
  transport: number;
  royalties: number;
  assurance: number;
  valeurEnDouane: number;
  subItems?: ResultDetails[];
}

export interface CalculationResults {
  results023: ResultDetails;
  results312?: ResultDetails;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  sources?: { title: string; uri: string }[];
}
