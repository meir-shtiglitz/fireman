const express = require('express');
const app = express();

app.use('/api/operations/dashboard', (_request, response, next) => {
  if (process.env.FIREMAN_RELEASE_SHA) response.set('X-Fireman-Revision', process.env.FIREMAN_RELEASE_SHA);
  next();
});

const cors = require('cors');

const bodyParser = require('body-parser');

const multer = require('multer');
const upload = multer({ dest: 'uploads/' });

require('dotenv').config();

// const { connection } = require('./controlers/db');

const usersRoute = require('./routes/users');
const contactRoute = require('./routes/contact');
const recommendRoute = require('./routes/recommend');
const assetsRoute = require('./routes/media');
const videosRoute = require('./routes/videos');
const emailRoute = require('./routes/email'); // Import the new email route
const quoteRoute = require('./routes/quote'); // Import the new quote route
const eventRoute = require('./routes/event'); // Import event route
const trickRoute = require('./routes/trick'); // Import trick route
const eventTrickRoute = require('./routes/eventTrick'); // Import eventTrick route
const path = require("path");

const { uploadFiles } = require('./controlers/uploadAssets');
const { startReminderCron } = require('./services/reminder');

const mongoose = require('mongoose');

//connect to MongoDB
mongoose.connect(process.env.DATABASE, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
}).then(() => console.log("conected to DB"))
  .catch(error => console.log(error));

// connect to db
// connection.connect((err) => {
//     if (err) {
//       console.error('error connecting: ' + err.stack);
//       return;
//     }
//     console.log('connected as id ' + connection.threadId);
//   });
//   connection.end();



// Content runs alongside the legacy Fireman routes when provisioned for this account.
try {
  require('./operations/contentRollout')(app);
} catch {
  console.error('Fireman content dashboard could not start; legacy routes remain available');
}

// Remote MCP is opt-in and never falls through to the public SPA.
const { mountMcp } = require('./routes/mcp');
const mcpConfig = require('./services/mcp/auth').config(process.env);
if (mcpConfig) {
  mountMcp(app, mcpConfig, require('./services/mcp/dependencies').createDependencies());
} else {
  mountMcp(app, null);
}

app.use(cors());
app.use(bodyParser.json());
// app.use(bodyParser.urlencoded({extended: true}));


const adminAuth = require('./services/ownerAuth').ownerAuth({}, require('./services/firemanAdminSession').createFiremanAdminVerifier({
  User: require('./models/user'), secret: process.env.TOKEN_SECRET,
}));
app.use(['/api/tricks', '/api/event-tricks', '/api/events', '/api/quotes', '/api/send-quote-email'], adminAuth);
app.use('/api/users', usersRoute);
app.use('/api/contact', contactRoute);
app.use('/api/recommend', recommendRoute);
app.use('/api/media', assetsRoute);
app.use('/api/videos', videosRoute);
app.use('/api', emailRoute); // Use the new email route
app.use('/api/quotes', quoteRoute); // Mount quote routes
app.use('/api/events', eventRoute); // Mount event routes
app.use('/api/tricks', trickRoute); // Mount trick routes
app.use('/api/event-tricks', eventTrickRoute); // Mount eventTrick routes

startReminderCron(); // Initialize event reminder cron task

// trieng to load the client from server
const buildPath = path.join(__dirname, 'build');
app.use(express.static(buildPath));

app.get('*', (req, res, next) => {
  console.log('req.baseUrl', req.baseUrl)
  if (!req.baseUrl.includes('api')) {
    res.sendFile(`${buildPath}/index.html`);
  } else {
    next()
  }
})

app.get('/test', (req, res) => {
  res.send('it works :)')
})

const port = process.env.PORT || 3030;
app.listen(port, () => {
  console.log(`server running on port ${port}`)
})
