import { describe, expect, it } from 'vitest'
import { message, unknownCode } from '../../../codec/result'
import { STEPS as YAESU_STEPS } from '../../codec/tables'
import { formatSkip, formatStep, GRID_OF_STEP, STEPS } from './tables'

describe('tables', () => {
  it("adds the 9 kHz step to Yaesu's, each with its grid", () => {
    expect(STEPS.size).toBe(YAESU_STEPS.size + 1)
    expect([formatStep(0), formatStep(9), formatStep(10), formatStep(11)]).toEqual(['5 kHz', '100 kHz', '9 kHz', unknownCode(11)])
    expect(GRID_OF_STEP).toHaveLength(STEPS.size)
    expect([formatSkip(1), formatSkip(2)]).toEqual([message('yaesu:skip.skip'), message('yaesu:skip.select')])
  })
})
