export const tokenMessage = (token: string) =>
  token ? `Save this token as REFRACTO_PROJECT_TOKEN. You won’t see it again.\n${token}` : "Upload token revoked."
