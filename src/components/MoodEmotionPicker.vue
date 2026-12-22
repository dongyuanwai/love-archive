<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MoodMark from '@/components/MoodMark.vue'
import { ApiError } from '@/api/request'
import { createCustomEmotion, deleteCustomEmotion, getCustomEmotions, type CustomEmotion } from '@/api/custom-emotions'
import { useArchiveStore } from '@/stores/archive'
import type { MoodKind } from '@/types/domain'

const props = defineProps<{
  mood: MoodKind
  options: string[]
  modelValue: string
  original?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const store = useArchiveStore()
const limit = 6
const maxWordLength = 6
const userId = computed(() => store.user.isLoggedIn ? store.user.id : undefined)
const entries = ref<CustomEmotion[]>([])
const category = computed(() => entries.value.filter(item => item.mood === props.mood.toUpperCase()))
const words = computed(() => category.value.map(item => item.word))
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const open = ref(false)
const draft = ref('')
const word = computed(() => draft.value.trim())
const pendingLetters = ref(0)
const wordLength = computed(() => Array.from(word.value).length)
const count = computed(() => Math.max(0, wordLength.value - pendingLetters.value))
const tooLong = computed(() => count.value > maxWordLength)

// 部分微信输入法会把候选拼音一起报给 input。仅暂缓计数，不改写输入框内容。
type WordInputEvent = Event | { detail: { value: string; cursor?: number } }
const trackInput = (event: WordInputEvent) => {
  if (!('detail' in event) || typeof event.detail !== 'object') return
  const { value, cursor = value.length } = event.detail
  pendingLetters.value = value.slice(0, cursor).match(/[a-zü'’]+$/i)?.[0].length ?? 0
}
const finishInput = (event: WordInputEvent) => {
  pendingLetters.value = 0
  if ('detail' in event && typeof event.detail === 'object') draft.value = event.detail.value
}

const choices = computed(() => {
  const items = [...props.options, ...words.value]
  if (props.original && !items.includes(props.original)) items.push(props.original)
  return items
})
const duplicate = computed(() => props.options.includes(word.value) || words.value.includes(word.value))
const valid = computed(() => !saving.value && !loading.value && !failed.value && !!word.value && wordLength.value <= maxWordLength && !duplicate.value && words.value.length < limit)

let session = 0
const load = async () => {
  if (!userId.value || loading.value) return
  const current = session
  loading.value = true
  failed.value = false
  try {
    const result = await getCustomEmotions()
    if (current === session) entries.value = result.items
  } catch {
    if (current === session) failed.value = true
  } finally {
    if (current === session) loading.value = false
  }
}

watch(userId, (id, previous) => {
  session++
  open.value = false
  entries.value = []
  loading.value = failed.value = saving.value = false
  if (previous && !props.options.includes(props.modelValue)) emit('update:modelValue', props.options[0] ?? '')
  if (id) void load()
}, { immediate: true })

const startAdding = () => {
  if (saving.value || loading.value) return
  if (failed.value) return load()
  if (!userId.value) {
    uni.navigateTo({ url: '/pages/login/index?target=create&back=1' })
    return
  }
  if (words.value.length >= limit) {
    uni.showToast({ title: '这类心情已满，长按可移除自定义词', icon: 'none' })
    return
  }
  draft.value = ''
  pendingLetters.value = 0
  open.value = true
}
const close = () => {
  if (!saving.value) open.value = false
}
const add = async () => {
  if (!open.value || !userId.value || !valid.value) return
  const current = session
  saving.value = true
  try {
    const entry = await createCustomEmotion(props.mood, word.value)
    if (current !== session) return
    entries.value.push(entry)
    if (entry.mood === props.mood.toUpperCase()) emit('update:modelValue', entry.word)
    open.value = false
  } catch (error) {
    if (current !== session) return
    uni.showToast({ title: error instanceof Error ? error.message : '心情词添加失败', icon: 'none' })
    if (error instanceof ApiError && error.statusCode === 409) {
      await load()
      if (current === session && (failed.value || words.value.length >= limit)) open.value = false
    }
  } finally {
    if (current === session) saving.value = false
  }
}
const confirmInput = (event: WordInputEvent) => {
  finishInput(event)
  void add()
}
const remove = async (item: string) => {
  const entry = category.value.find(row => row.word === item)
  if (!entry || saving.value || loading.value) return
  const current = session
  const { confirm } = await uni.showModal({
    title: `移除「${item}」？`,
    content: '只从你的心情词里移除，之前的记录会保留原词。',
    confirmText: '移除',
    confirmColor: '#bb5548',
  })
  if (!confirm || current !== session || saving.value) return
  saving.value = true
  try {
    await deleteCustomEmotion(entry.id)
  } catch (error) {
    // 另一台设备已移除该词时，本地同步移除即可。
    if (!(error instanceof ApiError && error.statusCode === 404)) {
      if (current === session) uni.showToast({ title: error instanceof Error ? error.message : '心情词移除失败', icon: 'none' })
      return
    }
  } finally {
    if (current === session) saving.value = false
  }
  if (current !== session) return
  entries.value = entries.value.filter(row => row.id !== entry.id)
  if (entry.mood === props.mood.toUpperCase() && props.modelValue === item && props.original !== item) {
    emit('update:modelValue', props.options[0] ?? '')
  }
}
</script>

<template>
  <view class="emotions" :class="{ 'emotions--sad': mood === 'sad' }">
    <view class="emotion-list">
      <view
        v-for="item in choices"
        :key="item"
        class="emotion-option"
        :class="{ 'emotion-option--active': modelValue === item }"
        role="button"
        hover-class="tap-muted"
        @tap="emit('update:modelValue', item)"
        @longpress="remove(item)"
      >{{ item }}</view>
      <view class="emotion-option emotion-add" role="button" hover-class="tap-muted" @tap="startAdding">
        <text v-if="loading">加载中…</text>
        <text v-else-if="failed">重新加载</text>
        <template v-else><text class="emotion-plus">＋</text>自定义</template>
      </view>
    </view>
    <text v-if="failed" class="emotion-hint">自定义心情加载失败，仍可使用预设心情</text>
    <text v-else-if="words.length" class="emotion-hint">长按可移除自定义心情</text>
    <view v-if="open" class="emotion-mask" @touchmove.stop.prevent @tap="close">
      <view class="emotion-dialog" @tap.stop>
        <MoodMark :mood="mood" />
        <text class="dialog-title">添加专属心情</text>
        <text class="dialog-subtitle">{{ mood === 'happy' ? '开心' : '难过' }}的时候，你还会怎么形容？</text>
        <view class="word-field">
          <input
            v-model="draft"
            class="word-input"
            :focus="open"
            :disabled="saving"
            :maxlength="-1"
            :placeholder="mood === 'happy' ? '比如，心里冒泡' : '比如，有点想家'"
            :cursor-spacing="90"
            confirm-type="done"
            @input="trackInput"
            @blur="finishInput"
            @confirm="confirmInput"
          />
          <text class="word-count" :class="{ 'word-tip--error': tooLong }">{{ count }}/{{ maxWordLength }}</text>
        </view>
        <text v-if="tooLong" class="word-tip word-tip--error">最多输入 {{ maxWordLength }} 个字</text>
        <text v-else-if="duplicate" class="word-tip word-tip--error">这个词已经有啦，换一个试试</text>
        <text v-else class="word-tip">只添加到你的个人心情词里</text>
        <view class="dialog-actions">
          <button class="secondary-button" :disabled="saving" @tap="close">取消</button>
          <button class="primary-button" :loading="saving" :disabled="!valid" @tap="add">添加</button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.emotions { --tone: #a55544; --edge: #e4a177; --tint: #ffe7d4; --accent: #d87263; }
.emotions--sad { --tone: #536f89; --edge: #91aeca; --tint: #e5eef6; --accent: #6787a5; }
.emotion-list { display: flex; flex-wrap: wrap; gap: 14rpx; margin-top: 18rpx; }
.emotion-option { display: flex; max-width: 100%; min-width: 104rpx; min-height: 64rpx; padding: 0 22rpx; align-items: center; justify-content: center; border: 1rpx solid #eaded6; border-radius: 999rpx; background: #fff; color: #746662; font-size: 24rpx; line-height: 1.4; word-break: break-all; }
.emotion-option--active { border-color: var(--edge); background: var(--tint); color: var(--tone); font-weight: 700; }
.emotion-add { border: 2rpx dashed var(--edge); background: rgba(255,255,255,.62); color: var(--tone); font-weight: 600; }
.emotion-plus { margin-right: 5rpx; font-size: 30rpx; }
.emotion-hint, .word-tip { display: block; margin-top: 14rpx; color: #897670; font-size: 21rpx; }
.emotion-mask { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(53,35,33,.38); }
.emotion-dialog { display: flex; flex-direction: column; align-items: center; width: 620rpx; padding: 38rpx 34rpx 34rpx; border-radius: 36rpx; background: linear-gradient(180deg, #fff6ef, #fff 55%); box-shadow: 0 20rpx 64rpx rgba(82,47,37,.14); }
.emotions--sad .emotion-dialog { background: linear-gradient(180deg, #f1f6fc, #fff 55%); }
.dialog-title { margin-top: 14rpx; font-size: 34rpx; font-weight: 700; }
.dialog-subtitle { margin-top: 8rpx; color: #806f69; font-size: 24rpx; }
.word-field { display: flex; width: 100%; margin-top: 30rpx; align-items: center; border: 2rpx solid var(--edge); border-radius: 20rpx; padding: 0 22rpx; background: #fff; }
.word-input { min-width: 0; flex: 1; height: 90rpx; font-size: 30rpx; }
.word-count { color: #9c8f8a; font-size: 23rpx; }
.word-tip { align-self: flex-start; margin-left: 4rpx; }
.word-tip--error { color: #b04a39; }
.dialog-actions { display: flex; gap: 18rpx; width: 100%; margin-top: 34rpx; }
.dialog-actions button { flex: 1; min-height: 82rpx; font-size: 28rpx; border-radius: 22rpx; }
.dialog-actions .primary-button { background: var(--accent); color: white; box-shadow: none; }
.dialog-actions .primary-button[disabled] { background: #f3eeeb; color: #b1a5a0; }
</style>
