export const formatShortDate = (date: string) => {
  const parsed = new Date(date.replace(/-/g, '/'))
  return `${parsed.getMonth() + 1}月${parsed.getDate()}日`
}

export const formatDateTime = (date: string) => {
  const direct = new Date(date)
  const parsed = Number.isNaN(direct.getTime()) ? new Date(date.replace(/-/g, '/')) : direct
  const minute = String(parsed.getMinutes()).padStart(2, '0')
  return `${parsed.getFullYear()}年${parsed.getMonth() + 1}月${parsed.getDate()}日 ${parsed.getHours()}:${minute}`
}

// 记录日期是日历日期，不转换时区，也不补出不存在的时分。
export const formatRecordDate = (date: string) => {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return parts ? `${parts[1]}年${Number(parts[2])}月${Number(parts[3])}日` : date
}

export const todayString = () => {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
