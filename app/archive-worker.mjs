// Isolate the optional library proxy from the model provider and other Harness requests.
import { searchArchive } from './archive.mjs'
import { analyse } from './indicators.mjs'
import { discover } from './discovery.mjs'
process.on('message', async ({ id, query, analysis, lookup }) => {
  let result
  try { result = lookup ? await discover(lookup) : analysis ? await analyse(analysis) : await searchArchive(query) }
  catch (error) { result = lookup && ['BUSY','INVALID'].includes(error.code) ? {lookupError:error.code} : null }
  if (process.connected) process.send({ id, result })
})
process.once('disconnect', () => process.exit(0))
