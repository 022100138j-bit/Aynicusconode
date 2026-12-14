import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Feedback, Icon, imageTypes, imageUrl, useAction, useData } from './common';

function nextOrder(items) {
  return Math.min(999, items.reduce((max, item) => Math.max(max, item.sort_order), 0) + 1);
}

function TaxonomyForm({ record, parent, order, busy, onSave, onCancel }) {
  const noun = parent ? 'subcategoría' : 'categoría';
  return (
    <form id={parent ? 'subcategory-editor' : 'category-editor'} className="panel-card taxonomy-editor" onSubmit={onSave}>
      <h3>{(record ? 'Editar ' : 'Agregar ') + noun}</h3>
      {(record || parent) && (
        <p className="muted">
          {record && <strong>{record.name}</strong>}
          {parent && <span>{record ? ' · ' : 'Categoría principal · '}{parent.name}</span>}
        </p>
      )}
      <div className="form-grid">
        <label className="field">Nombre *
          <input name="name" maxLength={parent ? 110 : 100} required defaultValue={record?.name} />
        </label>
        <label className="field">Orden
          <input name="sort_order" type="number" min="0" max="999" required defaultValue={record?.sort_order ?? order} />
        </label>
        {!parent && (
          <label className="field full">Fotografía cuadrada
            <input name="image" type="file" accept={imageTypes} />
            <small>Hasta 5 MB.</small>
          </label>
        )}
      </div>
      <div className="actions taxonomy-actions">
        <button className="btn primary" disabled={busy}>{record ? 'Guardar cambios' : 'Agregar ' + noun}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

export default function Categories() {
  const [params, setParams] = useSearchParams();
  const list = useData('/admin/categories');
  const action = useAction(list.reload);
  const [editor, setEditor] = useState(null);
  const [feedbackCategory, setFeedbackCategory] = useState(null);
  const categories = list.data ?? [];
  const selected = params.get('category');
  const expanded = selected === 'cerradas' ? null
    : categories.find(category => String(category.id) === selected) ?? categories[0];
  const creatingCategory = editor?.type === 'category' && editor.categoryId == null;

  function openCategory(id) {
    setParams({ category: id == null ? 'cerradas' : String(id) });
  }

  function openEditor(type, categoryId, subcategoryId) {
    if (categoryId != null) openCategory(categoryId);
    setEditor({ type, categoryId, subcategoryId });
  }

  function mutate(categoryId, path, request, message) {
    setFeedbackCategory(categoryId);
    return action.run(path, request, message);
  }

  async function saveCategory(event, category) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    const path = '/admin/categories' + (category ? '/' + category.id : '');
    const saved = await mutate(category?.id, path, { method: category ? 'PATCH' : 'POST', body },
      category ? 'Categoría actualizada.' : 'Categoría agregada.');
    if (saved) setEditor(null);
  }

  async function saveSubcategory(event, category, subcategory) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.category_id = category.id;
    const path = '/admin/subcategories' + (subcategory ? '/' + subcategory.id : '');
    const saved = await mutate(category.id, path, { method: subcategory ? 'PATCH' : 'POST', body },
      subcategory ? 'Subcategoría actualizada.' : 'Subcategoría agregada.');
    if (saved) setEditor(null);
  }

  function toggleVisibility(category, subcategory) {
    const item = subcategory ?? category;
    const path = '/admin/' + (subcategory ? 'subcategories/' : 'categories/') + item.id;
    return mutate(category.id, path, { method: 'PATCH', body: { active: !item.active } },
      item.active ? 'El elemento se ocultó.' : 'El elemento está visible.');
  }

  async function remove(category, subcategory) {
    const item = subcategory ?? category;
    const noun = subcategory ? 'subcategoría' : 'categoría';
    if (!window.confirm('¿Eliminar la ' + noun + ' «' + item.name + '»? Esta acción es permanente.')) return;
    const path = '/admin/' + (subcategory ? 'subcategories/' : 'categories/') + item.id;
    if (await mutate(category.id, path, { method: 'DELETE' }, subcategory ? 'Subcategoría eliminada.' : 'Categoría eliminada.')) {
      if (!subcategory) {
        if (expanded?.id === category.id) setParams({});
        setFeedbackCategory(null);
      }
      if (editor?.categoryId === category.id) setEditor(null);
    }
  }

  const cancel = () => setEditor(null);
  const globalFeedback = feedbackCategory == null || !categories.some(category => category.id === feedbackCategory);

  return (
    <>
      <div className="taxonomy-toolbar">
        <p className="muted">Abre una categoría para gestionar sus subcategorías.</p>
        <button type="button" className="btn primary" disabled={action.busy || !list.data}
          aria-expanded={creatingCategory} onClick={() => openEditor('category')}>
          <Icon name="plus" />Nueva categoría
        </button>
      </div>
      <Feedback error={list.error || (globalFeedback && action.error)}
        message={globalFeedback && action.message} loading={list.loading && !list.data} />
      {list.data && (
        <div className="taxonomy-list">
          {creatingCategory && (
            <TaxonomyForm order={nextOrder(categories)} busy={action.busy} onSave={saveCategory} onCancel={cancel} />
          )}
          {!categories.length && !creatingCategory && <p className="panel-card muted">Aún no hay categorías de servicios.</p>}
          {categories.map(category => {
            const subcategories = category.subcategories ?? [];
            const isOpen = category.id === expanded?.id;
            const form = editor?.categoryId === category.id ? editor : null;
            const sectionId = 'taxonomy-category-' + category.id;
            return (
              <article className="panel-card taxonomy-card" key={category.id}>
                <div className="taxonomy-card-header">
                  <h2>
                    <button type="button" className="taxonomy-toggle" aria-expanded={isOpen}
                      aria-controls={sectionId} disabled={action.busy} onClick={() => {
                        openCategory(isOpen ? null : category.id);
                        setEditor(null);
                      }}>
                      <span className="taxonomy-chevron" aria-hidden="true" />
                      {category.image && <img className="category-thumb" src={imageUrl(category.image)} alt="" />}
                      <span>
                        <strong>{category.name}</strong>
                        <small>{subcategories.length} {subcategories.length === 1 ? 'subcategoría' : 'subcategorías'} · {category.active ? 'Visible' : 'Oculta'}</small>
                      </span>
                    </button>
                  </h2>
                  <div className="actions taxonomy-actions">
                    <button type="button" className="btn small ghost" disabled={action.busy}
                      onClick={() => openEditor('category', category.id)}><Icon name="edit" />Editar categoría</button>
                    <button type="button" className="btn small ghost" disabled={action.busy} onClick={() => toggleVisibility(category)}>
                      {category.active ? 'Ocultar' : 'Mostrar'}
                    </button>
                    <button type="button" className="btn small ghost danger" disabled={action.busy} onClick={() => remove(category)}>
                      Eliminar categoría
                    </button>
                  </div>
                </div>
                {feedbackCategory === category.id && <Feedback error={action.error} message={action.message} />}
                <div id={sectionId} className="taxonomy-card-details" hidden={!isOpen}>
                  {isOpen && (
                    <>
                      {form?.type === 'category' && (
                        <TaxonomyForm key={'category-' + category.id} record={category} busy={action.busy}
                          onSave={event => saveCategory(event, category)} onCancel={cancel} />
                      )}
                      <div className="taxonomy-subheading">
                        <h3>Subcategorías</h3>
                        <button type="button" className="btn small ghost" disabled={action.busy}
                          onClick={() => openEditor('subcategory', category.id)}>
                          <Icon name="plus" />Agregar subcategoría
                        </button>
                      </div>
                      {form?.type === 'subcategory' && form.subcategoryId == null && (
                        <TaxonomyForm parent={category} order={nextOrder(subcategories)} busy={action.busy}
                          onSave={event => saveSubcategory(event, category)} onCancel={cancel} />
                      )}
                      {subcategories.length ? (
                        <ul className="taxonomy-items" role="list">
                          {subcategories.map(item => (
                            <li key={item.id}>
                              <div className="taxonomy-item">
                                <div>
                                  <strong>{item.name}</strong>
                                  <small>Orden {item.sort_order} · {item.active ? 'Visible' : 'Oculta'}</small>
                                </div>
                                <div className="actions taxonomy-actions">
                                  <button type="button" className="btn small ghost" disabled={action.busy}
                                    aria-label={'Editar subcategoría ' + item.name}
                                    onClick={() => openEditor('subcategory', category.id, item.id)}>Editar</button>
                                  <button type="button" className="btn small ghost" disabled={action.busy}
                                    onClick={() => toggleVisibility(category, item)}>{item.active ? 'Ocultar' : 'Mostrar'}</button>
                                  <button type="button" className="btn small ghost danger" disabled={action.busy}
                                    aria-label={'Eliminar subcategoría ' + item.name} onClick={() => remove(category, item)}>Eliminar</button>
                                </div>
                              </div>
                              {form?.type === 'subcategory' && form.subcategoryId === item.id && (
                                <TaxonomyForm key={'subcategory-' + item.id} parent={category} record={item} busy={action.busy}
                                  onSave={event => saveSubcategory(event, category, item)} onCancel={cancel} />
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : <p className="muted taxonomy-empty">Esta categoría aún no tiene subcategorías.</p>}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
