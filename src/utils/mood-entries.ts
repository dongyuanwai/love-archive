import { ref } from 'vue'
import { apiRequest } from '@/api/request'

export const isShow = ref(false)
let requestId = 0

export const refreshMoodEntries = async (isRelease: boolean) => {
  const id = ++requestId
  if (isRelease) {
    isShow.value = true
    return
  }
  let isCheck = false
  try {
    const config = await apiRequest<{ isCheck: boolean }>({ path: '/app-config/mood-entries', auth: false })
    isCheck = config?.isCheck === true
  } catch {
    // 等到下次回到前台再读取配置。
  }
  if (id === requestId) isShow.value = isCheck
}
