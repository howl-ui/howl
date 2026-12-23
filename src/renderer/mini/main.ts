import { mount } from 'svelte'
import '../tokens.css'
import Mini from './Mini.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from mini/index.html')

mount(Mini, { target })
