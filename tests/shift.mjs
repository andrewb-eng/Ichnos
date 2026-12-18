// Earlier lab variant also capped the shift at twice the remaining vertical error.
export {prepareShift,shiftedRank} from '../web/recenter.js'
export const shiftLimit=(after,medianError)=>Math.min(.16,2*after,2*medianError*16/9)
