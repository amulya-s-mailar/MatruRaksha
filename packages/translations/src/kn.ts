import type { TranslationKey } from './en';
import { knCare } from './kn/care';
import { knCore } from './kn/core';
import { knManage } from './kn/manage';

/**
 * Kannada dictionary. Typed as Record<TranslationKey, string> so a missing key fails type-checking.
 * Uses simple, everyday Kannada. Should be reviewed by a native-speaking health educator before field deployment.
 */
export const kn: Record<TranslationKey, string> = { ...knCore, ...knCare, ...knManage };
