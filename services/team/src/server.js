// Team service: the internal area (/interne) used by the association's core members —
// people and members, the task kanban, purchases and budgets, ideas and the shared calendar.
import { createService } from '@fabrics/shared';
import { teamContext } from './context.js';
import { peopleRouter } from './people.js';
import { tasksRouter } from './tasks.js';
import { purchasesRouter } from './purchases.js';
import { ideasRouter } from './ideas.js';
import { calendarRouter } from './calendar.js';

const PORT = Number(process.env.TEAM_PORT ?? 4005);
const { app, listen } = createService('team');

// Only reachable through the gateway, which has already checked the team membership.
app.use(teamContext);
app.use('/', peopleRouter, tasksRouter, purchasesRouter, ideasRouter, calendarRouter);

listen(PORT);
