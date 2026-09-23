<script setup lang="ts">
import { ref } from 'vue'
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import ArchiveHome from '@/components/ArchiveHome.vue'
import { useAppShare } from '@/utils/share'

useAppShare()
const diary = ref<InstanceType<typeof ArchiveHome> | null>(null)
onShow(() => diary.value?.refresh())
onReachBottom(() => { void diary.value?.loadMoreRecords() })
</script>

<template>
  <ArchiveHome ref="diary" :overview="false" />
</template>
