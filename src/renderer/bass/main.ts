import { mount } from 'svelte'
import '../tokens.css'
import Bass from './Bass.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from bass/index.html')

mount(Bass, { target })
