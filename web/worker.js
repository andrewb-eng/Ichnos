import { library } from './library.js'
import { match } from './match.js'

// No DOM, media URL, session order or correct answer passes into this worker.
self.onmessage = ({data}) => self.postMessage(match(data, library))
