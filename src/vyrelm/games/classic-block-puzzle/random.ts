import { PIECE_TEMPLATES, type PieceTemplateId } from "./pieces.ts";
import { PIECE_COLORS, type PieceColor } from "./colors.ts";

const UINT32_RANGE = 0x1_0000_0000;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
export const GENERATOR_VERSION = 1;
export const REWARD_GENERATOR_VERSION = 1;
const REWARD_SEED_SALT = 0x9e3779b9;
export const COLOR_GENERATOR_VERSION = 1;
export const OBJECTIVE_GENERATOR_VERSION = 1;
const COLOR_SEED_SALT = 0x85ebca6b;
const OBJECTIVE_SEED_SALT = 0xc2b2ae35;

export interface RandomStep {
  readonly state: number;
  readonly value: number;
}

export function nextMulberry32(state: number): RandomStep {
  let nextState = (state + 0x6d2b79f5) >>> 0;
  let value = nextState;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return { state: nextState, value: (value ^ (value >>> 14)) >>> 0 };
}

export function nextRandomInteger(state: number, maximum: number): RandomStep {
  if (!Number.isInteger(maximum) || maximum < 0 || maximum >= UINT32_RANGE) {
    throw new RangeError("Random integer maximum must be an integer from 0 to 2^32 - 1.");
  }

  const range = maximum + 1;
  const limit = Math.floor(UINT32_RANGE / range) * range;
  let step = nextMulberry32(state);
  while (step.value >= limit) step = nextMulberry32(step.state);
  return { state: step.state, value: step.value % range };
}

export function shufflePieceBag(state: number): { readonly bag: readonly PieceTemplateId[]; readonly state: number } {
  const bag: PieceTemplateId[] = PIECE_TEMPLATES.map((template) => template.id);
  let nextState = state >>> 0;

  for (let index = bag.length - 1; index > 0; index -= 1) {
    const choice = nextRandomInteger(nextState, index);
    nextState = choice.state;
    [bag[index], bag[choice.value]] = [bag[choice.value]!, bag[index]!];
  }

  return { bag, state: nextState };
}

export function createRewardSeed(seed: number): number {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError("Run seed must be an unsigned 32-bit integer.");
  }
  return (seed ^ REWARD_SEED_SALT) >>> 0;
}

function deriveSeed(seed: number, salt: number): number {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError("Run seed must be an unsigned 32-bit integer.");
  }
  return (seed ^ salt) >>> 0;
}

export function createColorSeed(seed: number): number {
  return deriveSeed(seed, COLOR_SEED_SALT);
}

export function createObjectiveSeed(seed: number): number {
  return deriveSeed(seed, OBJECTIVE_SEED_SALT);
}

export function shuffleColorBag(state: number): { readonly bag: readonly PieceColor[]; readonly state: number } {
  const bag: PieceColor[] = PIECE_COLORS.map((color) => color.id);
  let nextState = state >>> 0;
  for (let index = bag.length - 1; index > 0; index -= 1) {
    const choice = nextRandomInteger(nextState, index);
    nextState = choice.state;
    [bag[index], bag[choice.value]] = [bag[choice.value]!, bag[index]!];
  }
  return { bag, state: nextState };
}

export function fnv1aSeed(timestamp: number, counter: number): number {
  if (!Number.isSafeInteger(timestamp) || !Number.isSafeInteger(counter) || counter < 0) {
    throw new RangeError("Seed fallback inputs must be safe non-negative integers.");
  }

  const bytes = new TextEncoder().encode(`${timestamp}:${counter}`);
  let hash = FNV_OFFSET_BASIS;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, FNV_PRIME) >>> 0;
  return hash;
}

let fallbackCounter = 0;

export function createRunSeed(
  cryptoApi: Pick<Crypto, "getRandomValues"> | null =
    typeof globalThis.crypto === "undefined" ? null : globalThis.crypto,
  timestamp = Date.now(),
): number {
  if (cryptoApi) {
    try {
      const seed = new Uint32Array(1);
      cryptoApi.getRandomValues(seed);
      return seed[0]!;
    } catch {
      // Fall through to the documented local fallback if browser crypto is unavailable.
    }
  }

  fallbackCounter = (fallbackCounter + 1) >>> 0;
  return fnv1aSeed(timestamp, fallbackCounter);
}
