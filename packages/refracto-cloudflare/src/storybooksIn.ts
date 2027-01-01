import { publishPreview } from "@better-apps/refracto/adapters/previewRetention"
import { storybookUpload } from "@better-apps/refracto/adapters/storybookUpload"
import type { DeletableObjects, ObjectStore } from "@better-apps/refracto/contracts/objectStore"
import type { StorybookStore } from "@better-apps/refracto/contracts/storybookStore"
import { contentTypeOf } from "@better-apps/refracto/engine/contentTypes"
import { RetentionPolicy } from "@better-apps/refracto/retentionPolicy"

export function storybooksIn(
  objects: ObjectStore & Partial<Pick<DeletableObjects, "delete">>,
  { takesForks = false }: Pick<StorybookStore, "takesForks"> = {},
  policy = new RetentionPolicy()
): StorybookStore {
  const remove = objects.delete

  return storybookUpload(
    objects,
    contentTypeOf,
    { takesForks },
    remove ? (number, id) => publishPreview({ ...objects, delete: remove }, number, id, policy) : undefined
  )
}
