const app = require('./app');
const env = require('./config/env');
app.listen(env.port, () => console.log(`SkillSwap running at ${env.appUrl} (port ${env.port})`));
