declare module "seedrandom" {
  export interface SeedRandomState {
    i: number;
    j: number;
    S: number[];
  }

  export interface SeedRandomOptions {
    entropy?: boolean;
    global?: boolean;
    state?: boolean;
  }

  export interface PRNG {
    (): number;
    int32(): number;
    quick(): number;
    double(): number;
    state?(): SeedRandomState;
  }

  export default function seedrandom(seed?: string, options?: SeedRandomOptions): PRNG;
}
