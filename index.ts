

import { startServer } from './server';
import { listenAgent, scanAgent } from './server/agent-scanner';

console.log("==== start ====")
// startServer()
const agents = scanAgent()
listenAgent(agents[0]!, event => {
    console.log(event)
})
console.log("-==== agents", agents)