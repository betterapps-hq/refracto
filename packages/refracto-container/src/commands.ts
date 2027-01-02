import { buildImage, captureImageName, hasImage } from "./captureImage.ts"
import { findContainerTool, runTool } from "./containerTools.ts"
import { prepareImage } from "./prepareImage.ts"
import { findPublishedImage } from "./publishedImage.ts"

export const COMMANDS = new Map(
  Object.entries({
    name: captureImageName,
    fetch: fetchImage,
    build,
    published
  } satisfies Record<string, () => Promise<string>>)
)

async function fetchImage(): Promise<string> {
  const tool = await findContainerTool()
  const image = await prepareImage(tool)
  // The first start of an image took up to 4 seconds on GitHub, and later ones 0.2. When it fails, the run itself says why.
  const args = ["run", ...tool.platformArgs, "--rm", "--entrypoint", "/usr/local/bin/node", image, "--version"]
  await runTool(tool.command, args, { limitMs: 30_000 })

  return image
}

async function published(): Promise<string> {
  const image = findPublishedImage(await captureImageName())

  if (!image) {
    throw new Error('No registry has the image that these files make. The workflow "Refracto image" publishes it.')
  }

  return image.address
}

async function build(): Promise<string> {
  const tool = await findContainerTool()
  const image = await captureImageName()

  if (!(await hasImage(tool, image))) {
    await buildImage(tool, image, (program, args) =>
      runTool(program, args, { onOutput: (text) => process.stderr.write(text) })
    )
  }

  return image
}
