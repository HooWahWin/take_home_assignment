import { createApp } from "./app.js";

const app = createApp();
const port = 6767;

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});
