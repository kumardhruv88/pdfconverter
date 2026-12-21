/// <reference lib="webworker" />
import * as Comlink from 'comlink'
import { pdfApi } from './api'

Comlink.expose(pdfApi)
