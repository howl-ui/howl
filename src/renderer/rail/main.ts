import { mount } from 'svelte'
import '../tokens.css'
import Rail from './Rail.svelte'

const target = document.getElementById('app')
if (!target) throw new Error('#app is missing from rail/index.html')

mount(Rail, { target })
