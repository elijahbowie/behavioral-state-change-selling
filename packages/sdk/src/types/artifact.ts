import type {
  ArtifactId,
  ArtifactKind,
  AttestationCode,
  AttestationValue,
  DeepPartial,
  KebabId,
} from "./common.js";
import type { ArtifactData, RequiredAttestation } from "./artifact-data.js";

export type ArtifactDraft<K extends ArtifactKind = ArtifactKind> = {
  id: KebabId;
  kind: K;
  invariantPropositionRef?: ArtifactId;
  data: DeepPartial<ArtifactData[K]>;
  attestations?: Partial<Record<AttestationCode, AttestationValue>>;
};

export type CompleteArtifact<K extends ArtifactKind = ArtifactKind> = {
  id: KebabId;
  kind: K;
  invariantPropositionRef?: ArtifactId;
  data: ArtifactData[K];
  attestations: Record<RequiredAttestation<K>, "met">;
};

export type ReferenceIndexItem = {
  id: ArtifactId;
  kind: ArtifactKind;
};
