

import { startServer } from './server';
import { startAgentWatcher } from './server/agent';
import { parseSessionMetaFile } from './server/agent/handle-session';

startAgentWatcher();