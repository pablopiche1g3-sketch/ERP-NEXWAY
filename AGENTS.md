# Reglas del Proyecto ERP-NEXWAY

## Bloc de Revisión del Administrador (`erp_admin_review_notepad`)

Este ERP incluye un **Bloc de Revisión del Administrador** (`src/components/AdminReviewNotepad.tsx`) guardado en Supabase (`public.system_config`, clave `erp_admin_review_notepad`), donde el administrador apunta observaciones, errores o ideas mientras prueba el sistema en PC o iPad.

### Cómo leerlo rápidamente
Cuando el usuario pida revisar, leer o ver el bloc de cambios / notas / observaciones del sistema:
1. Ejecutar el lector local:
   ```bash
   node scripts/read-review-notes.mjs
   ```
   *(Usa `--all` si pide ver también notas completadas o descartadas).*

### RESTRICCIÓN OBLIGATORIA (SIN EXCEPCIONES)
- **NUNCA** editar código fuente del ERP automáticamente después de leer el Bloc de Revisión.
- **SIEMPRE** seguir este protocolo estricto:
  1. Leer las notas pendientes desde el bloc y resumirlas agrupadas por módulo/prioridad.
  2. Crear un **plan de implementación claro y ordenado** (como artifact con `RequestFeedback: true` o propuesta estructurada) explicando exactamente qué se cambiará en cada observación.
  3. **Preguntar al usuario y detenerse** hasta recibir su confirmación o aprobación explícita del plan (o de los puntos específicos que apruebe).
- Solo después de implementar y verificar los puntos aprobados, ofrecer o ejecutar el cambio de estado de las notas resueltas:
  ```bash
  node scripts/read-review-notes.mjs --mark <ID> completado "Resumen breve de lo aplicado"
  ```

## Reglas Técnicas del Proyecto
- Al escribir en `public.system_config`, hacer upsert únicamente con `{ key, value }` (la tabla no tiene columna `updated_at`).
- No modificar `src/lib/admin-emails.ts` salvo petición explícita.
- No usar `"Tecnicolor"` como marca por defecto en plantillas genéricas o reportes del ERP.
