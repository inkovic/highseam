import { createCMSHandle } from '$lib/server';
import cmsConfig from './cms.config';

// No `Handle` annotation: SvelteKit 3 moved that type (@sveltejs/kit/hooks),
// and this file is the same under 2 and 3.
export const handle = createCMSHandle(cmsConfig);
