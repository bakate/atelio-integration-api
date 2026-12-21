export type History = Readonly<{ seed: number }>;

export const generateHistory = (seed: number): History => ({ seed });
