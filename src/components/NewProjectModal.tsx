import React, { useState } from 'react';
import { Button } from '@monority/ui/button';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { Stack } from '@monority/ui/stack';

interface NewProjectModalProps {
  onClose: () => void;
  onCreate: (input: { name: string; objective: string; phase: string }) => boolean;
}

export const NewProjectModal = React.memo(function NewProjectModal({
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [phase, setPhase] = useState('Cadrage');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = onCreate({ name, objective, phase });
    if (ok) {
      setName('');
      setObjective('');
      setPhase('Cadrage');
      onClose();
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onClose={onClose}
      title="Nouveau projet"
      description="Créez un espace local pour centraliser décisions, connaissances et sources."
    >
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <Input
            label="Nom du projet"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Refonte facturation, Rénovation cuisine…"
          />

          <Input
            label="Objectif principal (optionnel)"
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Quel résultat concret visez-vous ?"
          />

          <Input
            label="Phase initiale"
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
          />

          <Stack direction="horizontal" justify="end" gap="xs">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Créer le projet
            </Button>
          </Stack>
        </Stack>
      </form>
    </Modal>
  );
});
