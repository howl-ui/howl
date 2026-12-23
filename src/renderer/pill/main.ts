import { mount } from 'svelte'
import '../tokens.css'
import Pill from './Pill.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from pill/index.html')

mount(Pill, { target })
