export interface PublishedImage {
  /** What `captureImageName` said when it was built. After any change to the image's files, it no longer matches. */
  builtFrom: string
  /** Ends in the image's digest, so nobody can ever get another image from this address. */
  address: string
}

/** The finished image in the registry. The workflow "Refracto image" publishes it and prints this. */
const PUBLISHED_IMAGE: PublishedImage | null = {
  builtFrom: "refracto-capture-linux:2fa5d945ed913132",
  address:
    "ghcr.io/betterapps-hq/refracto-capture-linux@sha256:9b9196a463b663c36a05213b104b0dd5203dc2d2d2eb12f7e672e9776f9a8f86"
}

/** Returns the published image if it was made from the same files as an image with this name. */
export function findPublishedImage(
  ownName: string,
  published: PublishedImage | null = PUBLISHED_IMAGE
): PublishedImage | null {
  return published?.builtFrom === ownName ? published : null
}
