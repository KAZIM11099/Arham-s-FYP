import AnimatedValue from './AnimatedValue'
import { formatMoney } from '../utils/format'

function AnimatedMoney({ amount, className = '' }) {
  return <AnimatedValue value={amount} formatter={formatMoney} className={className} />
}

export default AnimatedMoney
