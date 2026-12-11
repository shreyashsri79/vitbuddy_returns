// Browser refresh credentials are HttpOnly cookies. Never persist tokens in JS storage.
export const readRefreshToken = async (): Promise<string | null> => null;
export const writeRefreshToken = async (_token: string): Promise<void> => {};
export const clearRefreshToken = async (): Promise<void> => {};
