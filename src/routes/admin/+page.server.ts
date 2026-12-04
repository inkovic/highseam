import type { PageServerLoad } from './$types';
import { loadDashboard } from '$lib/admin/server';

// 1.9.0: the dashboard's data and markup live in the package (loadDashboard +
// <Dashboard>), so it improves with the package. Add your own fields here.
export const load: PageServerLoad = ({ locals }) => loadDashboard(locals.cms, { user: locals.user });
