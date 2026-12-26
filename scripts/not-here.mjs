// "npm start" on this branch. GoDaddy runs it when the app is connected to the wrong branch.
console.error('This branch (main) holds the source code and cannot be run by GoDaddy.\nIn GoDaddy, connect the app to the branch "live" of the same repository and deploy again.\nOn a development computer use "npm run dev:api" and "npm run dev:web".');
process.exit(1);
